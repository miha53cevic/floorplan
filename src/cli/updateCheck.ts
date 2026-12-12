// The daily update check: whether a newer release than this binary is out, for the page's ⋯ menu and
// `floorplan --version`. At most one request a day per machine, whichever repository's server makes
// it: ~/.floorplan/update.json (FLOORPLAN_HOME) holds when it last asked and what it heard, and this
// file is its only writer. It asks the same API `floorplan update` does (GitHub's terms sanction the
// API for programs; reading the website's redirect would be scraping). Never from a checkout, never
// when settings.json says `"updateCheck": false`; a failed ask counts as the day's, and says nothing.
// The server asks at start and on a 6 h tick (server.ts); a newer release reaches the page in
// #planner-data and every stamp (`update`), as a dot on ⋯ and an item that copies `floorplan update`.
// Never in the agent's output.
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { isNewer, latestRelease } from './update.ts';
import { plannerHome } from './settings.ts';

export type UpdateInfo = {
  /** When it last asked (ms), whether or not GitHub answered */
  checkedAt: number;
  /** The latest release's x.y.z, as last heard; null before any answer */
  latest: string | null;
};

/** Between two asks */
export const CHECK_EVERY_MS = 24 * 60 * 60_000;
/** How long one ask may take before it counts as failed */
const TIMEOUT_MS = 5_000;

const updateFile = (): string => join(plannerHome(), 'update.json');

export function readUpdate(): UpdateInfo | null {
  const file = updateFile();
  if (!existsSync(file)) return null;
  try {
    const raw = JSON.parse(readFileSync(file, 'utf8')) as Partial<UpdateInfo>;
    if (typeof raw.checkedAt !== 'number') return null;
    return { checkedAt: raw.checkedAt, latest: typeof raw.latest === 'string' ? raw.latest : null };
  } catch {
    return null;
  }
}

export function saveUpdate(info: UpdateInfo): void {
  mkdirSync(plannerHome(), { recursive: true });
  const file = updateFile();
  // per process: two servers writing at once each rename a whole file
  const temp = `${file}.${process.pid}.tmp`;
  writeFileSync(temp, JSON.stringify(info));
  renameSync(temp, file);
}

/** The newer release `update.json` knows of, or null when there's none (or nothing is known). */
export function newerRelease(current: string): string | null {
  const latest = readUpdate()?.latest;
  return latest && isNewer(latest, current) ? latest : null;
}

/** The latest release's version, from GitHub's API; throws when it can't say. */
export const askGitHub = async (): Promise<string> =>
  (await latestRelease(undefined, undefined, AbortSignal.timeout(TIMEOUT_MS))).version;

export type CheckResult = 'skipped' | 'same' | 'changed' | 'failed';

/**
 * Asks `ask` for the latest version unless the file says someone asked within CHECK_EVERY_MS. The
 * time is written before asking, so servers starting together ask once, and a failure waits a day.
 */
export async function checkForUpdate(ask: () => Promise<string>, now: number = Date.now()): Promise<CheckResult> {
  const before = readUpdate();
  if (before && now - before.checkedAt < CHECK_EVERY_MS && now >= before.checkedAt) return 'skipped';
  saveUpdate({ checkedAt: now, latest: before?.latest ?? null });
  let latest: string;
  try {
    latest = await ask();
  } catch {
    return 'failed';
  }
  saveUpdate({ checkedAt: now, latest });
  return latest === before?.latest ? 'same' : 'changed';
}
