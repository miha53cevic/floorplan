import { describe, expect, test } from 'bun:test';
import { existsSync, mkdirSync, symlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { confirmUninstall, removeTargets, uninstallTargets } from '../src/cli/uninstall.ts';
import { tempRoot } from './helpers.ts';

const CLI = join(import.meta.dir, '..', 'src', 'cli', 'cli.ts');

/** A machine as install.sh leaves it, in a temp folder: the binary, a PATH link to it, the skill in both folders. */
function installed() {
  const root = tempRoot();
  const home = join(root, 'home', '.floorplan');
  const skillsDir = join(root, 'home', '.claude', 'skills');
  const agentsDir = join(root, 'home', '.agents', 'skills');
  const ours = join(root, 'bin-a');
  const other = join(root, 'bin-b');
  for (const dir of [join(home, 'bin'), join(skillsDir, 'floorplan'), join(agentsDir, 'floorplan'), ours, other])
    mkdirSync(dir, { recursive: true });
  writeFileSync(join(home, 'bin', 'floorplan'), '#!/bin/sh\n');
  writeFileSync(join(home, 'settings.json'), '{}');
  writeFileSync(join(skillsDir, 'floorplan', 'SKILL.md'), 'skill');
  writeFileSync(join(agentsDir, 'floorplan', 'SKILL.md'), 'skill');
  symlinkSync(join(home, 'bin', 'floorplan'), join(ours, 'floorplan'));
  symlinkSync(join(root, 'elsewhere'), join(other, 'floorplan'));
  return {
    root,
    home,
    skillsDir,
    agentsDir,
    ours,
    other,
    places: { home, skillsDirs: [skillsDir, agentsDir], binDirs: [ours, other] },
  };
}

describe('floorplan uninstall', () => {
  test("removes our PATH link, the skill and the home folder; leaves someone else's link and the plans", () => {
    const machine = installed();
    const targets = uninstallTargets(machine.places);
    expect(targets).toEqual([
      { kind: 'command', path: join(machine.ours, 'floorplan') },
      { kind: 'skill', path: join(machine.skillsDir, 'floorplan') },
      { kind: 'skill', path: join(machine.agentsDir, 'floorplan') },
      { kind: 'data', path: machine.home },
    ]);
    removeTargets(targets);
    expect(existsSync(join(machine.ours, 'floorplan'))).toBe(false);
    expect(existsSync(join(machine.skillsDir, 'floorplan'))).toBe(false);
    expect(existsSync(join(machine.agentsDir, 'floorplan'))).toBe(false);
    expect(existsSync(machine.home)).toBe(false);
    expect(Bun.spawnSync(['test', '-L', join(machine.other, 'floorplan')]).exitCode).toBe(0);
    expect(existsSync(join(machine.root, '.floorplan', 'sample.html'))).toBe(true);
    expect(uninstallTargets(machine.places)).toEqual([]);
  });

  test("a linked skill is a checkout's and is left, in either folder", () => {
    const machine = installed();
    removeTargets([{ kind: 'skill', path: join(machine.skillsDir, 'floorplan') }]);
    symlinkSync(machine.root, join(machine.skillsDir, 'floorplan'));
    expect(uninstallTargets(machine.places)).toEqual([
      { kind: 'command', path: join(machine.ours, 'floorplan') },
      { kind: 'skill', path: join(machine.agentsDir, 'floorplan') },
      { kind: 'data', path: machine.home },
    ]);
  });

  test('asks first; --yes skips it, and with no terminal to ask on it refuses', () => {
    const never = () => {
      throw new Error('asked');
    };
    expect(confirmUninstall(true, false, never)).toBe('go');
    expect(confirmUninstall(false, false, never)).toBe('refuse');
    expect(confirmUninstall(false, true, () => 'y')).toBe('go');
    expect(confirmUninstall(false, true, () => 'YES ')).toBe('go');
    expect(confirmUninstall(false, true, () => '')).toBe('cancel');
    expect(confirmUninstall(false, true, () => null)).toBe('cancel');
  });

  test('from a checkout it refuses and removes nothing', () => {
    const machine = installed();
    const result = Bun.spawnSync(['bun', CLI, 'uninstall', '--yes'], {
      cwd: machine.root,
      env: { ...process.env, FLOORPLAN_HOME: machine.home },
    });
    expect(result.exitCode).toBe(1);
    expect(result.stderr.toString()).toContain('bun run uninstall-local');
    expect(existsSync(machine.home)).toBe(true);
  });
});
