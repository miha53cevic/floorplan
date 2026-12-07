import { afterEach, describe, expect, test } from 'bun:test';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, readlinkSync, symlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { bump } from '../scripts/release.ts';
import { ASSET, installSkill, isNewer, latestRelease, parseRelease, replaceBinary } from '../src/cli/update.ts';
import { tempRoot } from './helpers.ts';

const PREFIX = 'https://github.com/miha53cevic/lens-plan/releases/download/';
const release = (tag: string, url = `${PREFIX}${tag}/${ASSET}`, name = ASSET) => ({
  tag_name: tag,
  body: '- feat: something\n',
  assets: [{ name, browser_download_url: url }],
});

/** A stand-in for the binary: a script that says `version` when asked, and records being run otherwise. */
const fakeBinary = (version: string): string =>
  `#!/bin/sh\nif [ "$1" = --version ]; then echo ${version}; exit 0; fi\necho "$@" >> "$(dirname "$0")/ran"\n`;

describe('isNewer', () => {
  test('compares x.y.z part by part', () => {
    expect(isNewer('0.2.0', '0.1.9')).toBe(true);
    expect(isNewer('v1.0.0', '0.9.9')).toBe(true);
    expect(isNewer('0.1.10', '0.1.9')).toBe(true);
    expect(isNewer('0.1.0', '0.1.0')).toBe(false);
    expect(isNewer('0.1.0', '0.2.0')).toBe(false);
  });
  test('anything but x.y.z is never newer', () => {
    expect(isNewer('0.2.0-beta', '0.1.0')).toBe(false);
    expect(isNewer('latest', '0.1.0')).toBe(false);
  });
});

describe('parseRelease', () => {
  test('reads the version, the binary and the notes', () => {
    expect(parseRelease(release('v0.2.0'))).toEqual({
      version: '0.2.0',
      assetUrl: `${PREFIX}v0.2.0/${ASSET}`,
      notes: '- feat: something',
    });
  });
  test("refuses a binary from anywhere but the repository's releases", () => {
    expect(parseRelease(release('v0.2.0', 'https://example.com/lens-plan'))).toBeNull();
    expect(
      parseRelease(release('v0.2.0', `https://github.com/someone/else/releases/download/v0.2.0/${ASSET}`)),
    ).toBeNull();
  });
  test('refuses a release without the binary or with an odd tag', () => {
    expect(parseRelease(release('v0.2.0', undefined, 'other.zip'))).toBeNull();
    expect(parseRelease(release('nightly'))).toBeNull();
    expect(parseRelease(null)).toBeNull();
  });
});

describe('downloading a release', () => {
  let stop: (() => void) | null = null;
  afterEach(() => {
    stop?.();
    stop = null;
  });

  /** A fake GitHub: the latest release, and its binary saying `says` when asked its version. */
  function github(version: string, says: string): { latest: string; prefix: string } {
    const server: Bun.Server<undefined> = Bun.serve({
      port: 0,
      fetch(request): Response {
        const url = new URL(request.url);
        if (url.pathname === '/latest') return Response.json(release(`v${version}`, `${server.url}dl/${ASSET}`));
        if (url.pathname === `/dl/${ASSET}`) return new Response(fakeBinary(says));
        return new Response('no', { status: 404 });
      },
    });
    stop = () => server.stop(true);
    return { latest: `${server.url}latest`, prefix: `${server.url}dl/` };
  }

  test('replaces the binary with the newer one', async () => {
    const { latest, prefix } = github('0.2.0', '0.2.0');
    const dir = tempRoot();
    const target = join(dir, 'lens-plan');
    writeFileSync(target, fakeBinary('0.1.0'), { mode: 0o755 });
    const found = await latestRelease(latest, prefix);
    expect(found.version).toBe('0.2.0');
    await replaceBinary(target, found);
    expect(spawnSync(target, ['--version'], { encoding: 'utf8' }).stdout.trim()).toBe('0.2.0');
  });

  test("keeps the old binary when the download isn't the version it should be", async () => {
    const { latest, prefix } = github('0.2.0', '0.1.5');
    const dir = tempRoot();
    const target = join(dir, 'lens-plan');
    writeFileSync(target, fakeBinary('0.1.0'), { mode: 0o755 });
    await expect(replaceBinary(target, await latestRelease(latest, prefix))).rejects.toThrow("isn't lens-plan 0.2.0");
    expect(spawnSync(target, ['--version'], { encoding: 'utf8' }).stdout.trim()).toBe('0.1.0');
  });

  test('a release whose binary is elsewhere is refused', async () => {
    const { latest } = github('0.2.0', '0.2.0');
    await expect(latestRelease(latest)).rejects.toThrow('has no');
  });
});

describe('installSkill', () => {
  test('writes the skill, then finds it current', () => {
    const skills = join(tempRoot(), 'skills');
    expect(installSkill('one', skills)).toBe('written');
    expect(installSkill('one', skills)).toBe('unchanged');
    expect(installSkill('two', skills)).toBe('written');
    expect(readFileSync(join(skills, 'lens-plan', 'SKILL.md'), 'utf8')).toBe('two');
  });
  test("leaves a checkout's link alone", () => {
    const root = tempRoot();
    const checkout = join(root, 'checkout');
    mkdirSync(checkout);
    writeFileSync(join(checkout, 'SKILL.md'), 'mine');
    const skills = join(root, 'skills');
    mkdirSync(skills);
    symlinkSync(checkout, join(skills, 'lens-plan'));
    expect(installSkill('theirs', skills)).toBe('linked');
    expect(readFileSync(join(checkout, 'SKILL.md'), 'utf8')).toBe('mine');
  });
});

test('bump steps the version', () => {
  expect(bump('0.1.9', 'patch')).toBe('0.1.10');
  expect(bump('0.1.9', 'minor')).toBe('0.2.0');
  expect(bump('0.1.9', 'major')).toBe('1.0.0');
});

describe('install.sh', () => {
  const macArm = process.platform === 'darwin' && process.arch === 'arm64';
  const script = join(import.meta.dir, '..', 'install.sh');

  function install(dir: string, binary: string, pathDir: string) {
    return spawnSync('sh', [script], {
      encoding: 'utf8',
      env: {
        ...process.env,
        HOME: join(dir, 'home'),
        LENS_PLAN_HOME: join(dir, 'home', '.lens-plan'),
        LENS_PLAN_BIN_DIR: pathDir,
        PATH: `${pathDir}:/usr/bin:/bin`,
        LENS_PLAN_INSTALL_URL: `file://${binary}`,
      },
    });
  }

  test.skipIf(!macArm)('installs, links onto the PATH and runs setup; again, it updates', () => {
    const dir = tempRoot();
    const binary = join(dir, 'download');
    writeFileSync(binary, fakeBinary('0.3.0'));
    const pathDir = join(dir, 'pathbin');
    mkdirSync(pathDir);
    const first = install(dir, binary, pathDir);
    expect(first.status).toBe(0);
    const bin = join(dir, 'home', '.lens-plan', 'bin', 'lens-plan');
    expect(readlinkSync(join(pathDir, 'lens-plan'))).toBe(bin);
    expect(first.stdout).toContain('lens-plan 0.3.0 is in');
    expect(readFileSync(join(dir, 'home', '.lens-plan', 'bin', 'ran'), 'utf8')).toBe('setup\n');
    // an update: setup again, then the planners stopped
    expect(install(dir, binary, pathDir).status).toBe(0);
    expect(readFileSync(join(dir, 'home', '.lens-plan', 'bin', 'ran'), 'utf8')).toBe('setup\nsetup\nstop --all\n');
  });

  test.skipIf(!macArm)('leaves another lens-plan on the PATH alone', () => {
    const dir = tempRoot();
    const binary = join(dir, 'download');
    writeFileSync(binary, fakeBinary('0.3.0'));
    const pathDir = join(dir, 'pathbin');
    mkdirSync(pathDir);
    symlinkSync('/somewhere/checkout/src/cli/cli.ts', join(pathDir, 'lens-plan'));
    const result = install(dir, binary, pathDir);
    expect(result.status).toBe(0);
    expect(result.stdout).toContain("isn't this install's");
    expect(readlinkSync(join(pathDir, 'lens-plan'))).toBe('/somewhere/checkout/src/cli/cli.ts');
  });

  test.skipIf(!macArm)("stops when the download doesn't run", () => {
    const dir = tempRoot();
    const binary = join(dir, 'download');
    writeFileSync(binary, 'not a program');
    const pathDir = join(dir, 'pathbin');
    mkdirSync(pathDir);
    const result = install(dir, binary, pathDir);
    expect(result.status).not.toBe(0);
    expect(existsSync(join(dir, 'home', '.lens-plan', 'bin', 'lens-plan'))).toBe(false);
  });
});
