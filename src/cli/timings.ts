// Timings, for debugging slowness, as lens keeps them (lens's src/cli-app/timings.ts): the CLI, the
// server, the page and the plan's SDK each record how long their steps took, one JSON line each, in
// the machine's ~/.floorplan/timings.jsonl, whatever the repository: the file is what the reader hands
// over to have floorplan's speed looked at. Each run starts with a line about the machine.
// `floorplan timings` reads them back. On unless settings.json says `"timings": false`.
// Sides: `cli` and `server` (`record`/`timed` here), `page` (page/timings.ts, batched to POST /api/timings)
// and `plan` (the SDK posts {type:'timing'} to the page, which forwards it). The file is halved past
// MAX_BYTES; a failed write is ignored. A new step worth watching is a `record`/`timed`/`addTiming`.
import { appendFileSync, existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { arch, cpus, platform, release, totalmem } from 'node:os';
import { basename, join } from 'node:path';
import { performance } from 'node:perf_hooks';
import { plannerHome, readSettings } from './settings.ts';
import pkg from '../../package.json' with { type: 'json' };

/** Who recorded a step: the command, the server, the planner page, or the SDK in a plan's frame */
export type TimingSide = 'cli' | 'server' | 'page' | 'plan';
export const TIMING_SIDES: TimingSide[] = ['cli', 'server', 'page', 'plan'];

export interface Timing {
  /** ISO time the step ended */
  at: string;
  /** The process that recorded it (its pid and start), so one run's steps read together */
  run: string;
  side: TimingSide;
  name: string;
  ms: number;
  /** What the step worked on: a plan and its revision, how many blocks */
  detail?: string;
  /** The repository's folder name: one file holds every repository's runs */
  repo?: string;
}

/** What a run ran on: the first line of each run, so runs from different machines compare */
export interface TimingHost {
  at: string;
  run: string;
  host: { os: string; arch: string; cpu: string; cores: number; memoryGb: number; bun: string; floorplan: string };
}

export const timingsPath = (): string => join(plannerHome(), 'timings.jsonl');

/** Past this the file is cut to its newer half: it is for the last runs, not a history */
const MAX_BYTES = 1_000_000;
/** How many of the last run's steps `floorplan timings` lists in order */
const LAST_RUN_STEPS = 40;

const RUN = `${process.pid}@${new Date().toISOString()}`;
/** The file this run's host line went to: again when that's another file, or it was cut or cleared */
let hostWrittenTo: string | null = null;
/** Whether timings are on, read once per process (the server's lasts its life) */
let on: boolean | null = null;

const timingsOn = (): boolean => (on ??= readSettings().timings);

/** Forgets what this process read and wrote: for tests, which change the settings under it. */
export function resetTimings(): void {
  on = null;
  hostWrittenTo = null;
}

/** Records a step that took `ms`, for the repository at `root`; nothing when timings are off. */
export function record(root: string | null, side: TimingSide, name: string, ms: number, detail?: string): void {
  if (!timingsOn()) return;
  const timing: Timing = { at: new Date().toISOString(), run: RUN, side, name, ms: Math.round(ms * 10) / 10 };
  if (detail) timing.detail = detail;
  if (root) timing.repo = basename(root);
  write([timing]);
}

/** Records steps the page posted (its own, and its plan's), as they came. */
export function recordAll(
  root: string,
  timings: { side: TimingSide; name: string; ms: number; detail?: string }[],
): void {
  if (!timingsOn() || timings.length === 0) return;
  const at = new Date().toISOString();
  const repo = basename(root);
  write(
    timings.map(({ side, name, ms, detail }) => ({
      at,
      run: RUN,
      side,
      name,
      ms: Math.round(ms * 10) / 10,
      ...(detail && { detail }),
      repo,
    })),
  );
}

/**
 * Runs `work` and records how long it took (until its promise settles, when it returns one). The
 * detail is asked only when the step is recorded, and may read what the step returned.
 */
export function timed<T>(
  root: string | null,
  side: TimingSide,
  name: string,
  work: () => T,
  detail?: (result: Awaited<T> | undefined) => string,
): T {
  if (!timingsOn()) return work();
  const start = performance.now();
  const done = (result?: Awaited<T>) => record(root, side, name, performance.now() - start, detail?.(result));
  const result = work();
  if (result instanceof Promise) {
    result.then(done, () => done());
    return result;
  }
  done(result as Awaited<T>);
  return result;
}

function hostLine(): TimingHost {
  return {
    at: new Date().toISOString(),
    run: RUN,
    host: {
      os: `${platform()} ${release()}`,
      arch: arch(),
      cpu: cpus()[0]?.model.trim() ?? 'unknown',
      cores: cpus().length,
      memoryGb: Math.round(totalmem() / 2 ** 30),
      bun: process.versions.bun ?? 'none',
      floorplan: pkg.version,
    },
  };
}

function write(timings: Timing[]): void {
  try {
    mkdirSync(plannerHome(), { recursive: true });
    const path = timingsPath();
    const lines: (Timing | TimingHost)[] =
      hostWrittenTo === path && existsSync(path) ? timings : [hostLine(), ...timings];
    hostWrittenTo = path;
    appendFileSync(path, lines.map((line) => JSON.stringify(line) + '\n').join(''));
    if (statSync(path).size > MAX_BYTES) {
      const kept = readFileSync(path, 'utf8').split('\n').filter(Boolean);
      writeFileSync(path, kept.slice(Math.floor(kept.length / 2)).join('\n') + '\n');
      // the run's host line may be in the half that went
      hostWrittenTo = null;
    }
  } catch {
    // a debugging aid never fails what it measures (a folder gone, a disk full)
  }
}

export function readTimings(): { timings: Timing[]; hosts: TimingHost[] } {
  const path = timingsPath();
  const timings: Timing[] = [];
  const hosts: TimingHost[] = [];
  if (!existsSync(path)) return { timings, hosts };
  for (const line of readFileSync(path, 'utf8').split('\n')) {
    if (!line) continue;
    try {
      const entry = JSON.parse(line);
      if (typeof entry?.name === 'string' && typeof entry.ms === 'number') timings.push(entry);
      else if (entry?.host && typeof entry.run === 'string') hosts.push(entry);
    } catch {
      // a line cut by a crash mid-write
    }
  }
  return { timings, hosts };
}

/** One step across the timings read: how often, and how long */
export interface TimingStat {
  repo: string;
  side: TimingSide;
  name: string;
  count: number;
  median: number;
  max: number;
  last: number;
  lastDetail: string | null;
}

/** Each step's stats, per repository, in the order each first appears */
function timingStats(timings: Timing[]): TimingStat[] {
  const steps = new Map<string, Timing[]>();
  for (const timing of timings) {
    const key = `${timing.repo ?? ''} ${timing.side} ${timing.name}`;
    const list = steps.get(key);
    if (list) list.push(timing);
    else steps.set(key, [timing]);
  }
  return [...steps.values()].map((list) => {
    const sorted = list.map((timing) => timing.ms).sort((a, b) => a - b);
    const last = list[list.length - 1]!;
    return {
      repo: last.repo ?? '',
      side: last.side,
      name: last.name,
      count: list.length,
      median: sorted[Math.floor((sorted.length - 1) / 2)]!,
      max: sorted[sorted.length - 1]!,
      last: last.ms,
      lastDetail: last.detail ?? null,
    };
  });
}

const ms = (value: number): string => (value < 10 ? value.toFixed(1) : String(Math.round(value))) + ' ms';

/** Rows as columns; numbers line up on the right. */
function table(rows: string[][]): string[] {
  const widths = rows[0]!.map((_, column) => Math.max(...rows.map((row) => row[column]!.length)));
  return rows.map((row) =>
    row
      .map((cell, column) =>
        /^[\d.]+( ms)?$/.test(cell) ? cell.padStart(widths[column]!) : cell.padEnd(widths[column]!),
      )
      .join('  ')
      .trimEnd(),
  );
}

/**
 * `floorplan timings`: each step's count, median, max and last, per repository, then the last run's
 * machine and its steps in order. `repo` keeps one repository's; `json` prints them as kept.
 */
export function timingsReport(repo: string | null, json: boolean): string {
  const read = readTimings();
  const timings = repo === null ? read.timings : read.timings.filter((timing) => timing.repo === repo);
  const runs = new Set(timings.map((timing) => timing.run));
  const hosts = read.hosts.filter((host) => runs.has(host.run));
  if (json) return JSON.stringify({ hosts, timings }, null, 2);
  if (timings.length === 0) {
    return timingsOn()
      ? `No timings yet${repo === null ? '' : ` for ${repo}`}: open a plan.`
      : 'No timings: they are off ("timings": false in ~/.floorplan/settings.json).';
  }
  const out = [`${timings.length} timings in ${timingsPath()}${timingsOn() ? '' : ' (timings are off now)'}`, ''];
  out.push(
    ...table([
      ['repo', 'step', 'count', 'median', 'max', 'last', 'last detail'],
      ...timingStats(timings).map((stat) => [
        stat.repo,
        `${stat.side} ${stat.name}`,
        String(stat.count),
        ms(stat.median),
        ms(stat.max),
        ms(stat.last),
        stat.lastDetail ?? '',
      ]),
    ]),
  );
  const lastRun = timings[timings.length - 1]!.run;
  const steps = timings.filter((timing) => timing.run === lastRun).slice(-LAST_RUN_STEPS);
  const host = hosts.find((line) => line.run === lastRun)?.host;
  const machine = host
    ? `${host.os} ${host.arch}, ${host.cpu} (${host.cores} cores), ${host.memoryGb} GB, bun ${host.bun}, floorplan ${host.floorplan}`
    : 'machine not recorded';
  out.push('', `the last run (${lastRun}, ${steps[0]!.repo ?? 'no repository'}), on ${machine}`);
  out.push(`its last ${steps.length} steps in order:`, '');
  out.push(
    ...table(
      steps.map((timing) => [
        timing.at.slice(11, 23),
        `${timing.side} ${timing.name}`,
        ms(timing.ms),
        timing.detail ?? '',
      ]),
    ),
  );
  return out.join('\n');
}
