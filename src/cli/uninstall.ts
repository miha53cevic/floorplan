// `floorplan uninstall`, for the released binary: removes what install.sh and `setup` put on the
// machine (the PATH link, the skill in each agent skills folder, ~/.floorplan/ with the binary in it). Plans in repositories'
// .floorplan/ folders stay. Like install.sh and `setup`, it never touches something that isn't ours:
// a PATH link pointing elsewhere or a linked skill (a checkout's) is left.
import { existsSync, lstatSync, readlinkSync, rmSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';

export type UninstallTarget = { kind: 'command' | 'skill' | 'data'; path: string };

export type UninstallPlaces = {
  /** ~/.floorplan (FLOORPLAN_HOME): the binary is bin/floorplan in it */
  home: string;
  /** The agents' skills folders (skill.ts) */
  skillsDirs: string[];
  /** Where install.sh may have linked the command */
  binDirs: string[];
};

/** The folders install.sh links the command into, in its order. */
export const installBinDirs = (): string[] =>
  [
    process.env.FLOORPLAN_BIN_DIR,
    '/opt/homebrew/bin',
    '/usr/local/bin',
    join(homedir(), '.local', 'bin'),
    join(homedir(), '.bun', 'bin'),
  ].filter((dir): dir is string => Boolean(dir));

const isLink = (path: string): boolean => {
  try {
    return lstatSync(path).isSymbolicLink();
  } catch {
    return false;
  }
};

/** What's there to remove: only ours, only what exists. */
export function uninstallTargets(places: UninstallPlaces): UninstallTarget[] {
  const binary = join(places.home, 'bin', 'floorplan');
  const targets: UninstallTarget[] = [];
  const seen = new Set<string>();
  for (const dir of places.binDirs) {
    const link = join(dir, 'floorplan');
    if (seen.has(link) || !isLink(link)) continue;
    seen.add(link);
    if (resolve(dir, readlinkSync(link)) === binary) targets.push({ kind: 'command', path: link });
  }
  for (const dir of places.skillsDirs) {
    const skill = join(dir, 'floorplan');
    if (existsSync(skill) && !isLink(skill)) targets.push({ kind: 'skill', path: skill });
  }
  if (existsSync(places.home)) targets.push({ kind: 'data', path: places.home });
  return targets;
}

export function removeTargets(targets: UninstallTarget[]): void {
  for (const target of targets) rmSync(target.path, { recursive: true, force: true });
}

/**
 * Whether to go ahead: `--yes` does; otherwise the reader is asked, and with no terminal to ask on
 * (an agent's shell) it refuses rather than guess.
 */
export function confirmUninstall(yes: boolean, tty: boolean, ask: () => string | null): 'go' | 'refuse' | 'cancel' {
  if (yes) return 'go';
  if (!tty) return 'refuse';
  return /^y(es)?$/i.test((ask() ?? '').trim()) ? 'go' : 'cancel';
}

/** The listing shown before anything is removed; `show` prints a path (`~/…`). */
export function uninstallListing(
  targets: UninstallTarget[],
  show: (path: string) => string,
  working: string[],
): string {
  const detail = { command: '', skill: '/', data: '/   (binary, settings, timings)' } as const;
  return [
    'This removes floorplan and everything it kept on this machine:',
    '',
    ...targets.map((target) => `  ${target.kind.padEnd(10)}  ${show(target.path)}${detail[target.kind]}`),
    '',
    "Plans in your repositories' .floorplan/ folders are left as they are.",
    ...(working.length > 0
      ? [`! An agent is still working on ${working.join(', ')}: its reply will find no floorplan.`]
      : []),
  ].join('\n');
}
