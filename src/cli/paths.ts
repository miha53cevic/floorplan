import { spawnSync } from 'node:child_process';
import { basename, dirname, join, relative, resolve, sep } from 'node:path';

/** A failure the CLI prints as `floorplan: <message>` and the server answers with a 400. */
export class PlannerError extends Error {}

/** The repository the plans belong to: git's top level, or the folder itself outside git. */
export function findRoot(cwd: string): string {
  const git = spawnSync('git', ['rev-parse', '--show-toplevel'], { cwd, encoding: 'utf8' });
  const top = git.status === 0 ? git.stdout.trim() : '';
  return top || resolve(cwd);
}

/** floorplan's own folder: the plans, their assets and state, and the server's file. It ignores itself. */
export const plansDir = (root: string): string => join(root, '.floorplan');
export const serverFile = (root: string): string => join(root, '.floorplan', 'server.json');
export const serverLog = (root: string): string => join(root, '.floorplan', 'server.log');

// a plan's name is its file name without `.html`; it's also a folder name and a URL segment
const NAME = /^[A-Za-z0-9][A-Za-z0-9._-]{0,99}$/;

export function checkName(name: string): string {
  if (!NAME.test(name) || name.endsWith('.html')) throw new PlannerError(`not a plan name: ${name}`);
  return name;
}

export const planFile = (root: string, name: string): string => join(plansDir(root), `${checkName(name)}.html`);

/** Where a plan's state, snapshots and nothing else live: `.floorplan/<name>/`. Never served. */
export const stateDir = (root: string, name: string): string => join(plansDir(root), checkName(name));

/**
 * The plan an argument names: a name (`editor-layout`) or the file's path from `cwd`
 * (`.floorplan/editor-layout.html`). Plans live in `.floorplan/` only, so the page can list them
 * and the server can serve them and nothing else.
 */
export function planArg(root: string, cwd: string, arg: string): string {
  if (!arg.endsWith('.html')) return checkName(arg);
  const file = resolve(cwd, arg);
  if (dirname(file) !== plansDir(root)) {
    throw new PlannerError(`plans live in ${toPosix(relative(cwd, plansDir(root)) || '.')}/, not ${arg}`);
  }
  return checkName(basename(file, '.html'));
}

export const toPosix = (path: string): string => path.split(sep).join('/');

/** `file` from `root`, `/`-separated, as the page and the agent see it. */
export const relPath = (root: string, file: string): string => toPosix(relative(root, file));

/**
 * `path` (a decoded URL path's tail) inside `dir`, or null when it would leave it. Only what a plan
 * references beside it is served, never anything above its folder.
 */
export function inside(dir: string, path: string): string | null {
  if (path.includes('\0')) return null;
  const file = resolve(dir, path);
  return file.startsWith(dir + sep) ? file : null;
}

/** The content types of what a plan may load from `.floorplan/`: served by the server, inlined by an export */
export const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.txt': 'text/plain; charset=utf-8',
};
