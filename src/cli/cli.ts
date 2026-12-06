#!/usr/bin/env bun
// The `lens-plan` command. Everything but `serve` and `guide` talks to this repository's server,
// starting it when needed.
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { agentState, formatSeconds, workingFor } from '../shared/agent.ts';
import type { Delivery, PlanSummary } from '../shared/types.ts';
import { call, clearServerInfo, ensureServer, findServer, listServers, writeServerInfo } from './discovery.ts';
import { formatDelivery, mergeDeliveries } from './format.ts';
import guide from './guide.md' with { type: 'text' };
import { findRoot, planArg, planFile, PlannerError, relPath } from './paths.ts';
import { moveFromLens } from './store.ts';
import { startServer } from './server.ts';

const HELP = `lens-plan: plan with your agent in the browser

  lens-plan open <plan> [--no-open]   show a plan (.lens-plan/<plan>.html) in the planner
  lens-plan listen <plan>             wait for the user's next send and print it
  lens-plan reply <plan> <text | -> [--listen]
                                         show a reply in the planner (- reads stdin)
  lens-plan end <plan>                end a plan from the agent's side
  lens-plan list                      this repository's plans
  lens-plan ps                        every planner running on this machine, its plans and agents
  lens-plan stop [--all]              stop this repository's planner (--all: every one); agents
                                         listening on it are told to stop
  lens-plan guide                     how to write a plan (for agents)

<plan> is a name (editor-layout) or the file's path (.lens-plan/editor-layout.html).
`;

const IDLE_MS = 30 * 60_000;

const STOPPED =
  "STOPPED — the user stopped the planner. Stop listening, and don't start it again unless they ask. Nothing sent was lost.";

const home = (path: string): string => {
  const dir = process.env.HOME;
  return dir && path.startsWith(dir + '/') ? '~' + path.slice(dir.length) : path;
};

function duration(ms: number): string {
  const minutes = Math.floor(ms / 60_000);
  if (minutes < 60) return `${minutes}m`;
  return `${Math.floor(minutes / 60)}h ${minutes % 60}m`;
}

/** `lens-plan ps`: every server on the machine, its plans, and what their agents are doing. */
async function ps(): Promise<void> {
  const servers = await listServers();
  if (servers.length === 0) return console.log('No planners are running.');
  const now = Date.now();
  const width = Math.max(...servers.map((server) => home(server.root).length));
  let listening = 0;
  let working = 0;
  for (const server of servers) {
    let idle = '';
    let plans: PlanSummary[] = [];
    try {
      const health = (await (await fetch(`${server.url}/health`)).json()) as { idleMs?: number };
      idle = health.idleMs === undefined ? '' : ` · idle ${duration(health.idleMs)}`;
      plans = (await (await fetch(`${server.url}/api/plans`)).json()) as PlanSummary[];
    } catch {}
    console.log(
      `${home(server.root).padEnd(width)}   ${server.url}   up ${duration(now - Date.parse(server.started))}${idle}`,
    );
    const nameWidth = Math.max(0, ...plans.map((plan) => plan.name.length));
    for (const plan of plans) {
      const agent = agentState(plan, now);
      if (agent === 'listening') listening++;
      if (agent === 'working') working++;
      const doing =
        agent === 'listening'
          ? 'agent listening'
          : agent === 'working'
            ? `agent working · ${formatSeconds(workingFor(plan, now))}`
            : 'no agent';
      console.log(`  ${plan.name.padEnd(nameWidth)}   ${plan.status.padEnd(6)}  ${doing}`);
    }
  }
  const count = (n: number, what: string) => `${n} ${what}${n === 1 ? '' : 's'}`;
  console.log(
    `${count(servers.length, 'planner')} · ${listening} agent${listening === 1 ? '' : 's'} listening · ${working} working`,
  );
}

/** Stops a server and waits until it's gone, so a command run right after doesn't find it still up. */
async function stopServer(base: string, stillUp: () => Promise<unknown>): Promise<number> {
  const { told } = (await (await call(base, 'POST', '/api/stop')).json()) as { told?: number };
  const deadline = Date.now() + 5000;
  while (Date.now() < deadline && (await stillUp())) await Bun.sleep(100);
  return told ?? 0;
}

const toldText = (told: number): string =>
  told ? ` (told ${told} listening agent${told === 1 ? '' : 's'} to stop)` : '';

function openBrowser(url: string): void {
  const [command, ...args] =
    process.platform === 'darwin'
      ? ['open', url]
      : process.platform === 'win32'
        ? ['cmd', '/c', 'start', '""', url]
        : ['xdg-open', url];
  spawn(command!, args, { stdio: 'ignore', detached: true }).unref();
}

async function readStdin(): Promise<string> {
  return await new Response(Bun.stdin.stream()).text();
}

function requireFile(root: string, name: string): void {
  if (!existsSync(planFile(root, name))) {
    throw new PlannerError(`no plan at ${relPath(root, planFile(root, name))}; write it first`);
  }
}

async function listen(root: string, name: string): Promise<void> {
  const file = relPath(root, planFile(root, name));
  let base = await ensureServer(root);
  console.error(`lens-plan: listening on ${file}; this exits when the user sends something.`);
  for (;;) {
    let response: Response;
    try {
      response = await call(base, 'GET', `/api/plans/${encodeURIComponent(name)}/listen`);
    } catch (error) {
      if (error instanceof PlannerError) throw error;
      // the server went away (stopped or idle): what was sent is on disk, so a new one carries on
      await Bun.sleep(500);
      base = await ensureServer(root);
      continue;
    }
    if (response.status === 204) continue;
    const answer = (await response.json()) as { deliveries?: Delivery[]; stopped?: boolean };
    if (answer.stopped) {
      console.log(STOPPED);
      return;
    }
    const deliveries = answer.deliveries ?? [];
    console.log(formatDelivery(mergeDeliveries(deliveries), name, file));
    return;
  }
}

async function main(argv: string[]): Promise<void> {
  const flags = new Set(argv.filter((arg) => arg.startsWith('--')));
  const args = argv.filter((arg) => !arg.startsWith('--'));
  const [command, ...rest] = args;
  const cwd = process.cwd();

  if (!command || command === 'help' || flags.has('--help')) {
    console.log(HELP);
    return;
  }
  if (command === 'guide') {
    console.log(guide);
    return;
  }
  if (command === 'serve') {
    const rootAt = argv.indexOf('--root');
    const root = rootAt >= 0 && argv[rootAt + 1] ? argv[rootAt + 1]! : findRoot(cwd);
    const server = await startServer(root, {
      idleMs: IDLE_MS,
      onStop: () => {
        clearServerInfo(root);
        process.exit(0);
      },
    });
    writeServerInfo(root, server.port);
    for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP'] as const) process.on(signal, () => server.stop());
    console.log(`lens-plan serving ${root} on ${server.url}`);
    return;
  }

  if (command === 'ps') return ps();
  if (command === 'stop' && flags.has('--all')) {
    const servers = await listServers();
    if (servers.length === 0) console.log('No planners are running.');
    for (const server of servers) {
      const stillUp = async () => (await listServers()).some((other) => other.pid === server.pid);
      const told = await stopServer(server.url, stillUp).catch(() => 0);
      console.log(`Stopped ${home(server.root)}${toldText(told)}`);
    }
    return;
  }

  const root = findRoot(cwd);
  if (moveFromLens(root)) console.error('lens-plan: moved your plans from .lens/plans/ to .lens-plan/');
  if (command === 'list') {
    const base = await findServer(root);
    const plans = base
      ? ((await (await call(base, 'GET', '/api/plans')).json()) as PlanSummary[])
      : (await import('./store.ts')).listPlans(root);
    if (plans.length === 0) console.log('No plans in .lens-plan/ yet.');
    for (const plan of plans) {
      console.log(`${plan.name}  (${plan.status}, rev ${plan.revision})`);
    }
    return;
  }
  if (command === 'stop') {
    const base = await findServer(root);
    if (!base) console.log('No planner server is running for this repository.');
    else {
      const told = await stopServer(base, () => findServer(root));
      console.log(`Stopped.${toldText(told)}`);
    }
    return;
  }

  const target = rest[0];
  if (!target) throw new PlannerError(`${command} needs a plan: lens-plan ${command} <plan>`);
  const name = planArg(root, cwd, target);
  const path = `/api/plans/${encodeURIComponent(name)}`;

  if (command === 'open') {
    requireFile(root, name);
    const base = await ensureServer(root);
    await call(base, 'POST', `${path}/status`, { status: 'open' });
    const url = `${base}/?plan=${encodeURIComponent(name)}`;
    if (!flags.has('--no-open')) openBrowser(url);
    console.log(`Opened ${relPath(root, planFile(root, name))} at ${url}`);
    console.log(`Next: lens-plan listen ${name}  (as a background task if you can)`);
    return;
  }
  if (command === 'listen') {
    requireFile(root, name);
    await listen(root, name);
    return;
  }
  if (command === 'reply') {
    requireFile(root, name);
    const text = rest[1] === '-' ? await readStdin() : rest.slice(1).join(' ');
    if (!text.trim()) throw new PlannerError('reply needs a message: lens-plan reply <plan> "<text>" (or - for stdin)');
    const base = await ensureServer(root);
    await call(base, 'POST', `${path}/reply`, { text });
    console.log('Replied.');
    if (flags.has('--listen')) await listen(root, name);
    return;
  }
  if (command === 'end') {
    requireFile(root, name);
    const base = await ensureServer(root);
    await call(base, 'POST', `${path}/status`, { status: 'ended' });
    console.log('Ended.');
    return;
  }
  throw new PlannerError(`unknown command ${command}; see lens-plan help`);
}

main(process.argv.slice(2)).catch((error: unknown) => {
  if (error instanceof PlannerError) {
    console.error(`lens-plan: ${error.message}`);
    process.exit(1);
  }
  throw error;
});
