// `bun run install-local` / `bun run uninstall-local`: links this checkout's CLI onto the PATH and
// its skill into ~/.claude/skills, or removes those links. It only ever removes or replaces a link
// that points into this checkout, never a file or someone else's link.
import {
  accessSync,
  constants,
  chmodSync,
  existsSync,
  lstatSync,
  mkdirSync,
  readlinkSync,
  rmSync,
  symlinkSync,
} from 'node:fs';
import { homedir } from 'node:os';
import { delimiter, join, resolve } from 'node:path';

const REPO = resolve(import.meta.dir, '..');
const CLI = join(REPO, 'src', 'cli', 'cli.ts');
const SKILL = join(REPO, 'skills', 'lens-plan');
const SKILLS_DIR = join(homedir(), '.claude', 'skills');

// where a command goes: an explicit folder, else the usual ones in PATH order (lens puts its own
// `lens` in the first two too)
const CANDIDATES = [
  process.env.LENS_PLAN_BIN_DIR,
  '/opt/homebrew/bin',
  '/usr/local/bin',
  join(homedir(), '.local', 'bin'),
  join(homedir(), '.bun', 'bin'),
].filter((dir): dir is string => Boolean(dir));

const onPath = new Set((process.env.PATH ?? '').split(delimiter).map((dir) => resolve(dir)));

function writable(dir: string): boolean {
  try {
    accessSync(dir, constants.W_OK);
    return true;
  } catch {
    return false;
  }
}

/** What's at `path`: nothing, our link, or something else we must leave alone. */
function at(path: string, target: string): 'none' | 'ours' | 'other' {
  let stat;
  try {
    stat = lstatSync(path);
  } catch {
    return 'none';
  }
  if (!stat.isSymbolicLink()) return 'other';
  const points = resolve(join(path, '..'), readlinkSync(path));
  return points === target || points.startsWith(REPO + '/') ? 'ours' : 'other';
}

function link(path: string, target: string): boolean {
  const state = at(path, target);
  if (state === 'other') {
    console.error(`  skipped ${path}: something else is there; remove it first`);
    return false;
  }
  if (state === 'ours') rmSync(path);
  symlinkSync(target, path);
  console.log(`  linked ${path} -> ${target}`);
  return true;
}

function unlink(path: string, target: string): void {
  const state = at(path, target);
  if (state === 'ours') {
    rmSync(path);
    console.log(`  removed ${path}`);
  } else if (state === 'other') console.error(`  left ${path}: it isn't this checkout's link`);
}

function install(): void {
  const dir =
    CANDIDATES.find((candidate) => existsSync(candidate) && onPath.has(resolve(candidate)) && writable(candidate)) ??
    null;
  console.log('lens-plan: installing');
  chmodSync(CLI, 0o755);
  // the command's name before the rename: its link goes
  for (const old of CANDIDATES) unlink(join(old, 'lens-planner'), CLI);
  if (dir) link(join(dir, 'lens-plan'), CLI);
  else {
    console.error(
      `  no writable folder on your PATH among ${CANDIDATES.join(', ')}; set LENS_PLAN_BIN_DIR to one and run again`,
    );
  }
  mkdirSync(SKILLS_DIR, { recursive: true });
  link(join(SKILLS_DIR, 'lens-plan'), SKILL);
  console.log('Done. Start a new agent session to pick up /lens-plan.');
}

function uninstall(): void {
  console.log('lens-plan: uninstalling');
  for (const dir of CANDIDATES) {
    unlink(join(dir, 'lens-plan'), CLI);
    unlink(join(dir, 'lens-planner'), CLI);
  }
  unlink(join(SKILLS_DIR, 'lens-plan'), SKILL);
  console.log("Done. Plans in your repositories' .lens-plan/ are left as they are.");
}

const command = process.argv[2];
if (command === 'install') install();
else if (command === 'uninstall') uninstall();
else {
  console.error('usage: bun scripts/link.ts install | uninstall');
  process.exit(1);
}
