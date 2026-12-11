// `floorplan update` and `floorplan setup`, for the released binary (install.sh installs it). A
// release is made by hand with `bun run release` (scripts/release.ts): a GitHub Release tagged
// v<x.y.z> with one asset, the macOS (Apple silicon) binary. Update asks GitHub for the latest one,
// and when it's newer downloads it beside this binary and renames it over (running planners keep
// the old file open). It only ever downloads from this repository's releases.
import { spawnSync } from 'node:child_process';
import { chmodSync, existsSync, lstatSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { PlannerError } from './paths.ts';

export const REPOSITORY = 'miha53cevic/floorplan';
export const ASSET = 'floorplan-darwin-arm64';
export const LATEST_URL = `https://api.github.com/repos/${REPOSITORY}/releases/latest`;
export const DOWNLOAD_PREFIX = `https://github.com/${REPOSITORY}/releases/download/`;

/** More than any release's notes: a longer body is cut */
const MAX_NOTES = 4000;

export interface Release {
  /** x.y.z, without the tag's v */
  version: string;
  /** The binary's download address */
  assetUrl: string;
  /** Its notes, trimmed; empty when none */
  notes: string;
}

/** x.y.z (a leading v allowed) as numbers; null for anything else, a pre-release among them */
function parts(version: string): [number, number, number] | null {
  const match = /^v?(\d+)\.(\d+)\.(\d+)$/.exec(version.trim());
  return match ? [Number(match[1]), Number(match[2]), Number(match[3])] : null;
}

/** Whether `candidate` is a later release than `current`; false when either isn't x.y.z. */
export function isNewer(candidate: string, current: string): boolean {
  const next = parts(candidate);
  const now = parts(current);
  if (!next || !now) return false;
  for (let index = 0; index < 3; index++) {
    if (next[index] !== now[index]) return next[index]! > now[index]!;
  }
  return false;
}

/** GitHub's answer for the latest release: its version and the binary, or null when it has neither. */
export function parseRelease(body: unknown, prefix: string = DOWNLOAD_PREFIX): Release | null {
  if (typeof body !== 'object' || body === null) return null;
  const { tag_name: tag, assets, body: text } = body as { tag_name?: unknown; assets?: unknown; body?: unknown };
  if (typeof tag !== 'string' || !parts(tag) || !Array.isArray(assets)) return null;
  const asset = assets.find((item) => (item as { name?: unknown })?.name === ASSET) as
    { browser_download_url?: unknown } | undefined;
  const url = asset?.browser_download_url;
  // only this repository's own downloads: what runs next comes from nowhere else
  if (typeof url !== 'string' || !url.startsWith(prefix)) return null;
  const notes = typeof text === 'string' ? text.trim().slice(0, MAX_NOTES) : '';
  return { version: tag.replace(/^v/, ''), assetUrl: url, notes };
}

/** The latest release, as GitHub says. */
export async function latestRelease(
  url: string = LATEST_URL,
  prefix: string = DOWNLOAD_PREFIX,
  signal?: AbortSignal,
): Promise<Release> {
  let response: Response;
  try {
    // no token: a public repository's releases need none, and the binary carries no secret
    response = await fetch(url, {
      headers: { accept: 'application/vnd.github+json', 'user-agent': 'floorplan' },
      signal,
    });
  } catch {
    throw new PlannerError("couldn't reach GitHub to check for an update");
  }
  if (response.status === 404) throw new PlannerError('floorplan has no release yet');
  if (!response.ok) throw new PlannerError(`GitHub answered ${response.status} for the latest release`);
  const release = parseRelease(await response.json(), prefix);
  if (!release) throw new PlannerError(`the latest release has no ${ASSET}`);
  return release;
}

/**
 * Downloads the release's binary beside `target` and renames it over `target`, once it says it's
 * the version it should be. Nothing is replaced when any step fails.
 */
export async function replaceBinary(target: string, release: Release): Promise<void> {
  const temp = join(dirname(target), `.floorplan-${release.version}-${process.pid}`);
  try {
    let response: Response;
    try {
      response = await fetch(release.assetUrl, { headers: { 'user-agent': 'floorplan' } });
    } catch {
      throw new PlannerError(`couldn't download ${release.assetUrl}`);
    }
    if (!response.ok) throw new PlannerError(`the download answered ${response.status}`);
    try {
      writeFileSync(temp, new Uint8Array(await response.arrayBuffer()));
    } catch {
      throw new PlannerError(`can't write to ${dirname(target)}`);
    }
    chmodSync(temp, 0o755);
    const said = spawnSync(temp, ['--version'], { encoding: 'utf8', timeout: 30_000 });
    if (said.status !== 0 || said.stdout.trim() !== release.version) {
      throw new PlannerError(`the downloaded binary isn't floorplan ${release.version}; nothing was replaced`);
    }
    renameSync(temp, target);
  } finally {
    rmSync(temp, { force: true });
  }
}

export type SkillResult = 'written' | 'unchanged' | 'linked';

/**
 * Writes the skill to `<skillsDir>/floorplan/SKILL.md`. A link there is a checkout's
 * (`bun run install-local`) and is left alone: writing through it would change the checkout.
 */
export function installSkill(skill: string, skillsDir: string): SkillResult {
  const dir = join(skillsDir, 'floorplan');
  try {
    if (lstatSync(dir).isSymbolicLink()) return 'linked';
  } catch {}
  const file = join(dir, 'SKILL.md');
  if (existsSync(file) && readFileSync(file, 'utf8') === skill) return 'unchanged';
  mkdirSync(dir, { recursive: true });
  writeFileSync(`${file}.tmp`, skill);
  renameSync(`${file}.tmp`, file);
  return 'written';
}
