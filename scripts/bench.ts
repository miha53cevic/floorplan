// `bun run bench [base] [head] [--runs N]`: how fast one build of floorplan is against another, on this Mac.
//
//   base  a git ref; the latest v* tag by default
//   head  a git ref; the working tree by default (uncommitted changes included)
//
// Each side is compiled to a binary as a release is (`scripts/release.ts build`): a ref in a temporary
// git worktree with its own `bun install`, the working tree straight from here. Binaries, not source: from
// source the server bundles the page as it starts, which would swamp a cold `open`. Each side then gets
// its own temporary repository (the test fixture as `sample`) and its own FLOORPLAN_HOME, so the reader's
// settings, timings and servers are never touched. The scenarios run round by round in A B B A order, so
// drift (heat, background work) lands on both sides; the first rounds are discarded as warm-up.
//
// It prints a table of medians and p90s, flags a row whose median is ≥10% and ≥5 ms slower, and always
// exits 0: CLAUDE.md's marks are things to notice, not gates. Nothing is written but temporary folders,
// removed at the end (also on Ctrl-C).
import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync } from 'node:fs';
import { cpus, loadavg, release, tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { performance } from 'node:perf_hooks';
import { ASSET } from '../src/cli/update.ts';

const REPO = resolve(import.meta.dir, '..');
const FIXTURE = join(REPO, 'test', 'fixtures', 'plan.html');
const PLAN = 'sample';
/** A row is a regression when its median is slower by both of these */
const REGRESSION = { ratio: 0.1, ms: 5 };

// ---- the pure parts (test/bench.test.ts) ----

/** The value at percentile `p` (0–100) of `values`, by nearest rank. */
export function percentile(values: number[], p: number): number {
  if (values.length === 0) return NaN;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1))]!;
}

export const median = (values: number[]): number => {
  if (values.length === 0) return NaN;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = sorted.length >> 1;
  return sorted.length % 2 ? sorted[mid]! : (sorted[mid - 1]! + sorted[mid]!) / 2;
};

/** Which side goes first in round `round`: A B, B A, A B, … so over two rounds it's A B B A. */
export const order = <T>(round: number, a: T, b: T): [T, T] => (round % 2 === 0 ? [a, b] : [b, a]);

/** Whether head's median is a regression on base's. */
export const regressed = (base: number, head: number): boolean =>
  head - base >= REGRESSION.ms && (head - base) / base >= REGRESSION.ratio;

/** `+2.5%`, `-1.0%`, `0.0%` */
export function delta(base: number, head: number): string {
  const pct = ((head - base) / base) * 100;
  const text = `${Math.abs(pct).toFixed(1)}%`;
  return pct >= 0.05 ? `+${text}` : pct <= -0.05 ? `-${text}` : '0.0%';
}

// ---- building each side ----

interface Side {
  label: string;
  binary: string;
  /** The temporary repository it runs in */
  root: string;
  home: string;
  env: Record<string, string | undefined>;
}

const temps: string[] = [];
const worktrees: string[] = [];
const sides: Side[] = [];

function fail(message: string): never {
  console.error(`bench: ${message}`);
  cleanup();
  process.exit(1);
}

function temp(prefix: string): string {
  // realpath: macOS's /var is /private/var, and the server compares roots whole
  const dir = realpathSync(mkdtempSync(join(tmpdir(), `floorplan-bench-${prefix}-`)));
  temps.push(dir);
  return dir;
}

/** Runs a setup command quietly; shows its output and stops when it fails. */
function step(what: string, command: string, args: string[], cwd: string): string {
  const result = spawnSync(command, args, { cwd, encoding: 'utf8' });
  if (result.status !== 0) fail(`${what} failed:\n${result.stdout}${result.stderr}`);
  return result.stdout.trim();
}

const git = (args: string[]): string | null => {
  const result = spawnSync('git', args, { cwd: REPO, encoding: 'utf8' });
  return result.status === 0 ? result.stdout.trim() : null;
};

/** Compiles a side: a git ref in a worktree, or the working tree when `ref` is null. */
function prepare(ref: string | null): Side {
  let label: string;
  let binary: string;
  if (ref === null) {
    const dirty = git(['status', '--porcelain']) ? '+' : '';
    label = `working tree (${git(['rev-parse', '--short', 'HEAD'])}${dirty})`;
    console.error(`Building ${label}…`);
    const out = temp('head');
    step('the build', 'bun', ['scripts/release.ts', 'build', '--out', out], REPO);
    binary = join(out, ASSET);
  } else {
    const sha = git(['rev-parse', '--short', `${ref}^{commit}`]);
    if (!sha) fail(`${ref} isn't a commit here`);
    label = ref === sha ? sha : `${ref} (${sha})`;
    console.error(`Building ${label}…`);
    const tree = temp('ref');
    rmSync(tree, { recursive: true });
    step('git worktree add', 'git', ['worktree', 'add', '--detach', tree, sha], REPO);
    worktrees.push(tree);
    if (!existsSync(join(tree, 'scripts', 'release.ts'))) fail(`${ref} has no scripts/release.ts to build it with`);
    step('bun install', 'bun', ['install', '--frozen-lockfile'], tree);
    step('the build', 'bun', ['scripts/release.ts', 'build'], tree);
    binary = join(tree, 'dist', ASSET);
  }
  if (!existsSync(binary)) fail(`the build made no ${binary}`);
  const root = temp('repo');
  mkdirSync(join(root, '.floorplan'));
  cpSync(FIXTURE, join(root, '.floorplan', `${PLAN}.html`));
  const home = temp('home');
  const side: Side = { label, binary, root, home, env: { ...process.env, FLOORPLAN_HOME: home } };
  sides.push(side);
  return side;
}

/** Stops the sides' servers and removes the worktrees and temporary folders. Safe to call twice. */
function cleanup(): void {
  for (const side of sides.splice(0)) {
    spawnSync(side.binary, ['stop', '--all'], { cwd: side.root, env: side.env, stdio: 'ignore' });
  }
  for (const tree of worktrees.splice(0)) git(['worktree', 'remove', '--force', tree]);
  for (const dir of temps.splice(0)) rmSync(dir, { recursive: true, force: true });
}

// ---- the scenarios ----

/** Runs the side's binary to the end; its wall time in ms. */
function cli(side: Side, args: string[]): number {
  const start = performance.now();
  const result = spawnSync(side.binary, args, { cwd: side.root, env: side.env, encoding: 'utf8' });
  const ms = performance.now() - start;
  if (result.status !== 0) fail(`${side.label}: floorplan ${args.join(' ')} failed:\n${result.stdout}${result.stderr}`);
  return ms;
}

const base = (side: Side): string => {
  const info = JSON.parse(readFileSync(join(side.root, '.floorplan', 'server.json'), 'utf8')) as { port: number };
  return `http://127.0.0.1:${info.port}`;
};

const api = (side: Side, method: string, path: string, body?: unknown): Promise<Response> =>
  fetch(`${base(side)}/api/${path}`, {
    method,
    headers: { 'x-planner': '1', 'content-type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });

const serverUp = (side: Side): boolean => existsSync(join(side.root, '.floorplan', 'server.json'));

async function waitFor(what: string, check: () => Promise<boolean>): Promise<void> {
  const until = performance.now() + 5000;
  while (!(await check())) {
    if (performance.now() > until) fail(`timed out waiting for ${what}`);
    await Bun.sleep(5);
  }
}

interface Scenario {
  name: string;
  /** CLAUDE.md's rough mark, shown beside it */
  mark?: string;
  run(side: Side): Promise<number>;
}

const SCENARIOS: Scenario[] = [
  {
    name: 'cold open',
    mark: '~300 ms',
    async run(side) {
      if (serverUp(side)) cli(side, ['stop']);
      return cli(side, ['open', PLAN, '--no-open']);
    },
  },
  {
    name: 'warm open',
    mark: '~50 ms',
    async run(side) {
      if (!serverUp(side)) cli(side, ['open', PLAN, '--no-open']);
      return cli(side, ['open', PLAN, '--no-open']);
    },
  },
  { name: 'list', mark: '~50 ms', run: async (side) => cli(side, ['list']) },
  { name: 'guide', run: async (side) => cli(side, ['guide']) },
  {
    name: 'send → listen',
    mark: '~50 ms',
    async run(side) {
      const listen = Bun.spawn([side.binary, 'listen', PLAN], {
        cwd: side.root,
        env: side.env,
        stdout: 'pipe',
        stderr: 'pipe',
      });
      await waitFor('listen to be held', async () => {
        if (!serverUp(side)) return false;
        const plans = (await (await api(side, 'GET', 'plans')).json()) as { name: string; listening?: boolean }[];
        return plans.some((plan) => plan.name === PLAN && plan.listening);
      });
      const start = performance.now();
      const sent = await api(side, 'POST', `plans/${PLAN}/send`, { kind: 'feedback', message: 'bench' });
      if (!sent.ok) fail(`${side.label}: send answered ${sent.status}: ${await sent.text()}`);
      await listen.exited;
      const ms = performance.now() - start;
      const out = await new Response(listen.stdout).text();
      if (!out.startsWith('FEEDBACK')) fail(`${side.label}: listen printed:\n${out}`);
      // untimed, as the agent does: the reply confirms the send, or the next round's listen gets it again at once
      cli(side, ['reply', PLAN, 'bench']);
      return ms;
    },
  },
  {
    name: 'reply → page',
    mark: '~50 ms',
    async run(side) {
      const { stamp } = (await (await api(side, 'GET', 'stamp')).json()) as { stamp: string };
      // held as the page holds it (from `reply` starting until the page has the reply); given a moment to be held before the reply wakes it
      const woken = api(side, 'GET', `stamp?since=${encodeURIComponent(stamp)}&plan=${PLAN}`);
      await Bun.sleep(20);
      const start = performance.now();
      const reply = Bun.spawn([side.binary, 'reply', PLAN, 'bench'], {
        cwd: side.root,
        env: side.env,
        stdout: 'ignore',
        stderr: 'pipe',
      });
      await woken;
      // then reads the plan, as the page does on a new stamp: the reply is on screen after this
      await (await api(side, 'GET', `plans/${PLAN}`)).json();
      const ms = performance.now() - start;
      if ((await reply.exited) !== 0) fail(`${side.label}: reply failed: ${await new Response(reply.stderr).text()}`);
      return ms;
    },
  },
  { name: '--version', run: async (side) => cli(side, ['--version']) },
];

/** The server's own timings for these steps, from a side's timings.jsonl */
const SERVER_STEPS = ['start', 'send → listen', 'reply → page'];

function serverTimings(side: Side): Map<string, number[]> {
  const found = new Map<string, number[]>(SERVER_STEPS.map((name) => [name, []]));
  const file = join(side.home, 'timings.jsonl');
  if (!existsSync(file)) return found;
  for (const line of readFileSync(file, 'utf8').split('\n')) {
    try {
      const timing = JSON.parse(line) as { side?: string; name?: string; ms?: number };
      if (timing.side === 'server' && timing.name && typeof timing.ms === 'number')
        found.get(timing.name)?.push(timing.ms);
    } catch {
      // the host line, or an empty one
    }
  }
  return found;
}

// ---- the run ----

const ms = (value: number): string => (Number.isNaN(value) ? '—' : value < 10 ? value.toFixed(1) : value.toFixed(0));

function table(rows: string[][]): string {
  const widths = rows[0]!.map((_, column) => Math.max(...rows.map((row) => row[column]!.length)));
  return rows
    .map((row) =>
      row
        .map((cell, column) => (column === 0 ? cell.padEnd(widths[column]!) : cell.padStart(widths[column]!)))
        .join('   '),
    )
    .join('\n');
}

async function main(): Promise<void> {
  if (process.platform !== 'darwin' || process.arch !== 'arm64') fail('the release binary is macOS arm64 only');
  const argv = process.argv.slice(2);
  const runsAt = argv.indexOf('--runs');
  const runs = runsAt >= 0 ? Number(argv[runsAt + 1]) : 30;
  if (!Number.isInteger(runs) || runs < 1) fail('--runs needs a whole number');
  const refs = argv.filter((arg, i) => !arg.startsWith('--') && argv[i - 1] !== '--runs');
  const baseRef = refs[0] ?? git(['describe', '--tags', '--abbrev=0', '--match', 'v*']);
  if (!baseRef) fail('no v* tag to compare with; name a base ref');
  const warmup = 3;

  process.on('SIGINT', () => {
    cleanup();
    process.exit(130);
  });

  const a = prepare(baseRef);
  const b = prepare(refs[1] ?? null);

  const cpu = cpus();
  const load = loadavg()[0]!;
  console.log(`floorplan bench · ${a.label} vs ${b.label}`);
  console.log(
    `macOS ${release()} · ${cpu[0]?.model ?? 'unknown cpu'} · ${cpu.length} cores · bun ${Bun.version} · load ${load.toFixed(1)} · ${runs} runs`,
  );
  if (load > cpu.length / 4)
    console.log(`⚠ load ${load.toFixed(1)} is above ${cpu.length / 4}: the numbers will be noisy`);
  console.log('');

  const samples = new Map<Scenario, Map<Side, number[]>>();
  for (const scenario of SCENARIOS) {
    const bySide = new Map<Side, number[]>([
      [a, []],
      [b, []],
    ]);
    samples.set(scenario, bySide);
    process.stderr.write(`${scenario.name}…`);
    for (let round = 0; round < warmup + runs; round++) {
      for (const side of order(round, a, b)) {
        const took = await scenario.run(side);
        if (round >= warmup) bySide.get(side)!.push(took);
      }
    }
    process.stderr.write(' done\n');
  }

  const header = ['scenario', `base med`, 'p90', `head med`, 'p90', 'Δ med', 'mark', ''];
  const rows = [header];
  const regressions: string[] = [];
  for (const [scenario, bySide] of samples) {
    const [baseMed, headMed] = [median(bySide.get(a)!), median(bySide.get(b)!)];
    const flagged = regressed(baseMed, headMed);
    if (flagged) regressions.push(scenario.name);
    rows.push([
      scenario.name,
      `${ms(baseMed)} ms`,
      ms(percentile(bySide.get(a)!, 90)),
      `${ms(headMed)} ms`,
      ms(percentile(bySide.get(b)!, 90)),
      delta(baseMed, headMed),
      scenario.mark ?? '',
      flagged ? '⚠ slower' : '',
    ]);
  }
  console.log(`base: ${a.label}\nhead: ${b.label}\n`);
  console.log(table(rows));

  const [serverA, serverB] = [serverTimings(a), serverTimings(b)];
  const serverRows = [['server-side (its own timings)', 'base med', 'head med', 'Δ med']];
  for (const name of SERVER_STEPS) {
    const [x, y] = [median(serverA.get(name)!), median(serverB.get(name)!)];
    serverRows.push([name, `${ms(x)} ms`, `${ms(y)} ms`, Number.isNaN(x) || Number.isNaN(y) ? '' : delta(x, y)]);
  }
  console.log(`\n${table(serverRows)}\n`);
  console.log(
    regressions.length
      ? `Slower (≥${REGRESSION.ratio * 100}% and ≥${REGRESSION.ms} ms): ${regressions.join(', ')}.`
      : `No regressions (≥${REGRESSION.ratio * 100}% and ≥${REGRESSION.ms} ms).`,
  );
  cleanup();
}

if (import.meta.main) await main();
