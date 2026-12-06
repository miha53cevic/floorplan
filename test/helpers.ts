import { cpSync, mkdirSync, mkdtempSync, realpathSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

export const FIXTURE = join(import.meta.dir, 'fixtures', 'plan.html');

/** A fresh repository-like folder with `sample` in `.lens-plan/`. */
export function tempRoot(): string {
  // realpath: macOS's /var is /private/var, and the server compares roots whole
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'lens-plan-')));
  mkdirSync(join(root, '.lens-plan'), { recursive: true });
  cpSync(FIXTURE, join(root, '.lens-plan', 'sample.html'));
  return root;
}
