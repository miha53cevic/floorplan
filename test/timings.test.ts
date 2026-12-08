import { beforeEach, describe, expect, test } from 'bun:test';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { record, readTimings, resetTimings, timed, timingsPath, timingsReport } from '../src/cli/timings.ts';
import { tempRoot } from './helpers.ts';

// the timings go to a temp folder, never the real ~/.floorplan
const home = join(tempRoot(), '.home');
process.env.FLOORPLAN_HOME = home;

beforeEach(() => {
  rmSync(home, { recursive: true, force: true });
  mkdirSync(home, { recursive: true });
  resetTimings();
});

describe('timings', () => {
  test('a step is a line, after one about the machine, tagged with the repository', async () => {
    record('/work/shop', 'server', 'bundle', 101.234, 'from source');
    await timed(
      '/work/shop',
      'cli',
      'ensure server',
      async () => 'url',
      () => 'running',
    );
    const { timings, hosts } = readTimings();
    expect(hosts).toHaveLength(1);
    expect(hosts[0]!.host.floorplan).toBeString();
    expect(timings.map((timing) => [timing.side, timing.name, timing.repo, timing.detail])).toEqual([
      ['server', 'bundle', 'shop', 'from source'],
      ['cli', 'ensure server', 'shop', 'running'],
    ]);
    expect(timings[0]!.ms).toBe(101.2);
    // one host line per run
    expect(readFileSync(timingsPath(), 'utf8').split('\n').filter(Boolean)).toHaveLength(3);
  });

  test('on unless the settings turn them off', () => {
    writeFileSync(join(home, 'settings.json'), JSON.stringify({ timings: false }));
    resetTimings();
    record('/work/shop', 'server', 'bundle', 5);
    expect(existsSync(timingsPath())).toBe(false);
    expect(timingsReport(null, false)).toContain('they are off');
  });

  test('past 1 MB the file keeps its newer half', () => {
    const old = JSON.stringify({ at: 'x', run: 'old', side: 'server', name: 'old', ms: 1 });
    writeFileSync(timingsPath(), `${old}\n`.repeat(Math.ceil(1_100_000 / (old.length + 1))));
    record('/work/shop', 'server', 'new', 2);
    const size = readFileSync(timingsPath()).length;
    expect(size).toBeLessThan(700_000);
    expect(readTimings().timings.at(-1)!.name).toBe('new');
  });

  test('floorplan timings: each step’s count, median, max and last, then the last run in order', () => {
    for (const ms of [10, 30, 20]) record('/work/shop', 'page', 'plan ready', ms, 'demo rev 2');
    record('/work/other', 'server', 'start', 120);
    const report = timingsReport(null, false);
    expect(report).toMatch(/shop\s+page plan ready\s+3\s+20 ms\s+30 ms\s+20 ms\s+demo rev 2/);
    expect(report).toContain('the last run');
    expect(timingsReport('other', false)).not.toContain('plan ready');
    expect(JSON.parse(timingsReport(null, true)).timings).toHaveLength(4);
  });
});
