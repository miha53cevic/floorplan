import { afterAll, describe, expect, test } from 'bun:test';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tempRoot } from './helpers.ts';

const CLI = join(import.meta.dir, '..', 'src', 'cli', 'cli.ts');
const root = tempRoot();
const env = { ...process.env, FLOORPLAN_HOME: join(root, '.home') };

afterAll(() => {
  Bun.spawnSync(['bun', CLI, 'stop'], { cwd: root, env });
});

describe('the command', () => {
  test('open --listen shows the plan, then prints the next send', async () => {
    const child = Bun.spawn(['bun', CLI, 'open', 'sample', '--no-open', '--listen'], {
      cwd: root,
      env,
      stdout: 'pipe',
      // its "listening on …" note to the agent; the test reads what it prints
      stderr: 'ignore',
    });
    const serverFile = join(root, '.floorplan', 'server.json');
    const deadline = Date.now() + 10_000;
    while (!existsSync(serverFile) && Date.now() < deadline) await Bun.sleep(50);
    const { port } = JSON.parse(readFileSync(serverFile, 'utf8')) as { port: number };
    const base = `http://127.0.0.1:${port}/api/plans/sample`;
    // the send waits until the CLI is listening, as a user's would
    while (!((await (await fetch(base)).json()) as { listening: boolean }).listening) await Bun.sleep(50);
    await fetch(`${base}/send`, {
      method: 'POST',
      headers: { 'x-planner': '1', 'content-type': 'application/json' },
      body: JSON.stringify({ kind: 'feedback', message: 'hello' }),
    });
    const out = await new Response(child.stdout).text();
    expect(await child.exited).toBe(0);
    expect(out).toContain('Opened .floorplan/sample.html');
    expect(out).not.toContain('Next: floorplan listen');
    expect(out).toContain('FEEDBACK');
    expect(out).toContain('hello');
  }, 20_000);

  test('clear lists what floorplan keeps, and clears closed plans through the server', async () => {
    const { port } = JSON.parse(readFileSync(join(root, '.floorplan', 'server.json'), 'utf8')) as { port: number };
    writeFileSync(join(root, '.floorplan', 'old.html'), '<html><body><main>old</main></body></html>');
    await fetch(`http://127.0.0.1:${port}/api/plans/old/send`, {
      method: 'POST',
      headers: { 'x-planner': '1', 'content-type': 'application/json' },
      body: JSON.stringify({ kind: 'build', message: '' }),
    });
    const run = (...args: string[]) => {
      const result = Bun.spawnSync(['bun', CLI, ...args], { cwd: root, env });
      return { code: result.exitCode, out: result.stdout.toString(), err: result.stderr.toString() };
    };
    const listing = run('clear');
    expect(listing.out).toContain('.floorplan/old.html');
    expect(listing.out).not.toContain('sample.html');
    expect(run('clear', 'plans', 'sample').err).toContain("sample isn't built or ended");
    expect(run('clear', 'plans', '--all').out).toContain('Cleared 1 plan.');
    expect(existsSync(join(root, '.floorplan', 'old.html'))).toBe(false);
    expect(existsSync(join(root, '.floorplan', 'sample.html'))).toBe(true);
  }, 20_000);
});
