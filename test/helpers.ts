import { cpSync, mkdirSync, mkdtempSync, realpathSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

export const FIXTURE = join(import.meta.dir, 'fixtures', 'plan.html');

/** A fresh repository-like folder with `sample` in `.floorplan/`. */
export function tempRoot(): string {
  // realpath: macOS's /var is /private/var, and the server compares roots whole
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'floorplan-')));
  mkdirSync(join(root, '.floorplan'), { recursive: true });
  cpSync(FIXTURE, join(root, '.floorplan', 'sample.html'));
  return root;
}
