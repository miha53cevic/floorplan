import { describe, expect, test } from 'bun:test';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tailLines } from '../src/cli/report.ts';
import {
  ago,
  homeAsTilde,
  ISSUES_URL,
  issueUrl,
  MAX_URL,
  PASTE_BODY,
  reportBody,
  reportTitle,
  type ReportEnv,
} from '../src/shared/report.ts';
import { tempRoot } from './helpers.ts';

const ENV: ReportEnv = {
  version: '0.5.1',
  source: 'binary',
  os: 'darwin 24.6.0',
  arch: 'arm64',
  bun: '1.4.5',
  liveMocks: true,
  voice: 'ready',
  log: ['floorplan serving ~/repo'],
};

describe('report body', () => {
  test('what happened, then only the parts included', () => {
    const body = reportBody({ what: '  The send hung  ' });
    expect(body).toBe('### What happened\n\nThe send hung\n');
    const full = reportBody({
      what: 'x',
      error: { message: 'boom', stack: 'Error: boom\n  at a.ts:1', at: 0, where: 'save' },
      env: ENV,
      browser: 'Chrome 143',
      log: ENV.log,
    });
    expect(full).toContain('### Error on the page');
    expect(full).toContain('“Not saved” banner');
    expect(full).toContain('Error: boom\n  at a.ts:1');
    expect(full).toContain('- floorplan 0.5.1 (binary)');
    expect(full).toContain('- Chrome 143');
    expect(full).toContain('### Server log (last 1 lines)\n\n```\nfloorplan serving ~/repo\n```');
  });

  test('a fence in the log cannot end its block', () => {
    expect(reportBody({ what: 'x', log: ['```'] })).not.toContain('\n```\n```');
  });

  test('title: the first line, cut at 80', () => {
    expect(reportTitle('first\nsecond')).toBe('first');
    expect(reportTitle('a'.repeat(100))).toHaveLength(80);
  });

  test('home as ~, and how long ago', () => {
    expect(homeAsTilde('/Users/me/repo and /Users/me/x', '/Users/me')).toBe('~/repo and ~/x');
    expect(ago(0, 30_000)).toBe('just now');
    expect(ago(0, 120_000)).toBe('2 min ago');
    expect(ago(0, 3 * 3600_000)).toBe('3 h ago');
  });
});

describe('issue link', () => {
  test('carries the title, body and label', () => {
    const { url, fits } = issueUrl('It broke', 'body text');
    expect(fits).toBe(true);
    const parsed = new URL(url);
    expect(parsed.origin + parsed.pathname).toBe(ISSUES_URL);
    expect(parsed.searchParams.get('title')).toBe('It broke');
    expect(parsed.searchParams.get('body')).toBe('body text');
    expect(parsed.searchParams.get('labels')).toBe('bug');
    expect(url).not.toContain('+');
  });

  test('a body too long for a link asks to paste it instead', () => {
    const { url, fits } = issueUrl('t', 'x'.repeat(MAX_URL));
    expect(fits).toBe(false);
    expect(url.length).toBeLessThanOrEqual(MAX_URL);
    expect(new URL(url).searchParams.get('body')).toBe(PASTE_BODY);
  });
});

describe('server log tail', () => {
  test('the last lines, none when there is no log, no partial line from a cut', () => {
    const root = tempRoot();
    const file = join(root, 'log');
    expect(tailLines(file, 5)).toEqual([]);
    writeFileSync(file, 'a\n\nb\nc\n');
    expect(tailLines(file, 2)).toEqual(['b', 'c']);
    writeFileSync(file, 'x'.repeat(20_000) + '\nlast\n');
    expect(tailLines(file, 5)).toEqual(['last']);
  });
});
