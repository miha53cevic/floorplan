// What a report (⋯ → Report an issue…) says about this machine: GET /api/report. Read fresh on every ask; the
// log's tail only, read from its end, and the home folder shown as `~`. Never sent anywhere by the planner: the page
// puts it in a github.com link the reader opens and submits.
import { closeSync, existsSync, fstatSync, openSync, readSync } from 'node:fs';
import { arch, homedir, release } from 'node:os';
import pkg from '../../package.json' with { type: 'json' };
import { homeAsTilde, LOG_LINES, type ReportEnv } from '../shared/report.ts';
import { isBinary } from './bundle.ts';
import { serverLog } from './paths.ts';
import { readSettings } from './settings.ts';
import { whisperStatus } from './whisper.ts';

/** How much of the log's end is read for its last lines */
const TAIL_BYTES = 16 * 1024;

/** The last `count` non-empty lines of `file`, or none when it isn't there */
export function tailLines(file: string, count: number): string[] {
  if (!existsSync(file)) return [];
  const fd = openSync(file, 'r');
  try {
    const size = fstatSync(fd).size;
    const length = Math.min(size, TAIL_BYTES);
    const buffer = Buffer.alloc(length);
    readSync(fd, buffer, 0, length, size - length);
    const lines = buffer.toString('utf8').split('\n');
    // a cut first line is a partial one
    if (length < size) lines.shift();
    return lines.filter((line) => line.trim() !== '').slice(-count);
  } finally {
    closeSync(fd);
  }
}

export function reportEnv(root: string): ReportEnv {
  let voice: string | null = null;
  try {
    voice = whisperStatus().state;
  } catch {
    // a report still goes without it
  }
  const home = homedir();
  return {
    version: pkg.version,
    source: isBinary() ? 'binary' : 'checkout',
    os: `${process.platform} ${release()}`,
    arch: arch(),
    bun: Bun.version,
    liveMocks: readSettings().liveMocks,
    voice,
    log: tailLines(serverLog(root), LOG_LINES).map((line) => homeAsTilde(line, home)),
  };
}
