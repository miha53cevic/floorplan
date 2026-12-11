import { afterEach, describe, expect, test } from 'bun:test';
import { rmSync, writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { CHECK_EVERY_MS, checkForUpdate, newerRelease, readUpdate, saveUpdate } from '../src/cli/updateCheck.ts';
import { tempRoot } from './helpers.ts';

process.env.FLOORPLAN_HOME = join(tempRoot(), '.home');
const file = () => join(process.env.FLOORPLAN_HOME!, 'update.json');
afterEach(() => rmSync(file(), { force: true }));

describe('checkForUpdate', () => {
  test('asks when nothing is on file, and saves what it heard', async () => {
    expect(await checkForUpdate(async () => '0.5.0', 1_000)).toBe('changed');
    expect(readUpdate()).toEqual({ checkedAt: 1_000, latest: '0.5.0' });
  });

  test('asks no one within the day; asks again after it', async () => {
    saveUpdate({ checkedAt: 1_000, latest: '0.5.0' });
    let asked = 0;
    const ask = async () => {
      asked++;
      return '0.5.0';
    };
    expect(await checkForUpdate(ask, 1_000 + CHECK_EVERY_MS - 1)).toBe('skipped');
    expect(asked).toBe(0);
    expect(await checkForUpdate(ask, 1_000 + CHECK_EVERY_MS)).toBe('same');
    expect(asked).toBe(1);
  });

  test('a failure counts as the day’s check and keeps what was known', async () => {
    saveUpdate({ checkedAt: 0, latest: '0.4.1' });
    const now = 10 * CHECK_EVERY_MS;
    expect(
      await checkForUpdate(async () => {
        throw new Error('offline');
      }, now),
    ).toBe('failed');
    expect(readUpdate()).toEqual({ checkedAt: now, latest: '0.4.1' });
    expect(await checkForUpdate(async () => '0.5.0', now + 1)).toBe('skipped');
  });

  test('a clock set back asks again rather than waiting for the future', async () => {
    saveUpdate({ checkedAt: 5 * CHECK_EVERY_MS, latest: null });
    expect(await checkForUpdate(async () => '0.5.0', CHECK_EVERY_MS)).toBe('changed');
  });
});

describe('update.json', () => {
  test('a broken or odd file reads as nothing known', () => {
    mkdirSync(process.env.FLOORPLAN_HOME!, { recursive: true });
    writeFileSync(file(), '{not json');
    expect(readUpdate()).toBeNull();
    writeFileSync(file(), JSON.stringify({ latest: '1.0.0' }));
    expect(readUpdate()).toBeNull();
    writeFileSync(file(), JSON.stringify({ checkedAt: 1, latest: 7 }));
    expect(readUpdate()).toEqual({ checkedAt: 1, latest: null });
  });

  test('newerRelease names only a later x.y.z', () => {
    expect(newerRelease('0.4.0')).toBeNull();
    saveUpdate({ checkedAt: 1, latest: '0.5.0' });
    expect(newerRelease('0.4.0')).toBe('0.5.0');
    expect(newerRelease('0.5.0')).toBeNull();
    expect(newerRelease('0.6.0')).toBeNull();
  });
});
