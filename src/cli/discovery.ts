// How the CLI finds this repository's server, or starts one, and every server on the machine.
// `.lens-plan/server.json` holds a repository's server's port; `~/.lens-plan/servers/<pid>.json` lists
// them all. A server that doesn't answer /health is treated as gone.
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, openSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { performance } from 'node:perf_hooks';
import { isBinary } from './bundle.ts';
import { PlannerError, plansDir, serverFile, serverLog } from './paths.ts';
import { errorOf } from '../shared/text.ts';
import { plannerHome } from './settings.ts';
import { VERSION } from './server.ts';
import { record } from './timings.ts';

export type ServerInfo = { port: number; pid: number; root: string; version: number; started: string };

const CLI = join(import.meta.dir, 'cli.ts');

const registryDir = (): string => join(plannerHome(), 'servers');
const registryFile = (pid: number): string => join(registryDir(), `${pid}.json`);

/** Written by a server as it starts: in its repository, for that repository's commands, and in the machine's list. */
export function writeServerInfo(root: string, port: number): void {
  mkdirSync(plansDir(root), { recursive: true });
  const info: ServerInfo = { port, pid: process.pid, root, version: VERSION, started: new Date().toISOString() };
  writeFileSync(serverFile(root), JSON.stringify(info, null, 2));
  mkdirSync(registryDir(), { recursive: true });
  writeFileSync(registryFile(process.pid), JSON.stringify(info, null, 2));
}

/** Removes the files only when they're still this process's: a newer server may have replaced the repository's. */
export function clearServerInfo(root: string): void {
  const file = serverFile(root);
  if (readInfo(file)?.pid === process.pid) rmSync(file);
  rmSync(registryFile(process.pid), { force: true });
}

const readInfo = (file: string): ServerInfo | null => {
  try {
    return JSON.parse(readFileSync(file, 'utf8')) as ServerInfo;
  } catch {
    return null;
  }
};

const urlOf = (info: ServerInfo): string => `http://127.0.0.1:${info.port}`;

type Health = { root?: string; pid?: number; version?: number };

/** What a server says about itself, or null when it doesn't answer in time. */
async function health(url: string): Promise<Health | null> {
  try {
    return (await (await fetch(`${url}/health`, { signal: AbortSignal.timeout(1500) })).json()) as Health;
  } catch {
    return null;
  }
}

/** Every server on this machine that still answers, with its base URL. The dead ones' entries are dropped. */
export async function listServers(): Promise<(ServerInfo & { url: string })[]> {
  if (!existsSync(registryDir())) return [];
  const found = await Promise.all(
    readdirSync(registryDir())
      .filter((file) => file.endsWith('.json'))
      .map(async (file) => {
        const path = join(registryDir(), file);
        const info = readInfo(path);
        const said = info && (await health(urlOf(info)));
        if (info && said?.root === info.root && said.pid === info.pid) return { ...info, url: urlOf(info) };
        rmSync(path, { force: true });
        return null;
      }),
  );
  return found.filter((server) => server !== null).sort((a, b) => a.root.localeCompare(b.root));
}

/** The running server's base URL, or null when none answers. */
export async function findServer(root: string): Promise<string | null> {
  const info = readInfo(serverFile(root));
  if (!info) return null;
  const said = await health(urlOf(info));
  // a port reused by another repository's server, or a server from an older planner
  return said?.root === root && said.version === VERSION ? urlOf(info) : null;
}

/**
 * Starts a server for `root` in the background (its own process, outliving this command) and
 * waits until it answers. Its output goes to `.lens-plan/server.log`.
 */
export async function ensureServer(root: string): Promise<string> {
  const start = performance.now();
  const running = await findServer(root);
  if (running) {
    record(root, 'cli', 'ensure server', performance.now() - start, 'running');
    return running;
  }
  mkdirSync(plansDir(root), { recursive: true });
  const log = openSync(serverLog(root), 'a');
  // the binary is the CLI; from source, Bun runs cli.ts
  const args = isBinary() ? ['serve', '--root', root] : [CLI, 'serve', '--root', root];
  const child = spawn(process.execPath, args, {
    cwd: root,
    detached: true,
    stdio: ['ignore', log, log],
  });
  child.unref();
  const deadline = Date.now() + 10_000;
  while (Date.now() < deadline) {
    await Bun.sleep(150);
    const url = await findServer(root);
    if (url) {
      record(root, 'cli', 'ensure server', performance.now() - start, 'started');
      return url;
    }
    if (child.exitCode !== null) break;
  }
  throw new PlannerError(`the server didn't start; see ${serverLog(root)}`);
}

/** A call to the server as the CLI makes it, with the header the API asks every change to carry. */
export async function call(base: string, method: string, path: string, body?: unknown): Promise<Response> {
  const response = await fetch(`${base}${path}`, {
    method,
    headers: { 'x-planner': '1', 'content-type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (!response.ok) throw new PlannerError(await errorOf(response));
  return response;
}

/** The newest change to the server's own code (src/cli, and src/shared it imports), from a checkout; null in the binary. */
export function serverCodeChanged(): number | null {
  if (isBinary()) return null;
  let newest = 0;
  for (const dir of [import.meta.dir, join(import.meta.dir, '..', 'shared')]) {
    for (const file of readdirSync(dir)) {
      if (/\.(ts|md)$/.test(file)) newest = Math.max(newest, statSync(join(dir, file)).mtimeMs);
    }
  }
  return newest;
}
