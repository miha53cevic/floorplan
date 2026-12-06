// Writes src/shared/themes.json: the colors of the themes lens's theme menu suggests, as lens computes
// them (its accent and the chrome's workbench colors), so the planner needs no Shiki of its own.
// Run from this checkout with lens's: `bun scripts/themes.ts ../lens`, after a lens theme change.
import { writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const lens = resolve(process.argv[2] ?? join(import.meta.dir, '..', '..', 'lens'));
const highlight = (await import(join(lens, 'src', 'cli-app', 'render', 'highlight.ts'))) as {
  SUGGESTED_THEMES: string[];
  themeSwatch: (name: string) => Promise<unknown>;
};
const themes = await Promise.all(highlight.SUGGESTED_THEMES.map((name) => highlight.themeSwatch(name)));
const out = join(import.meta.dir, '..', 'src', 'shared', 'themes.json');
writeFileSync(out, JSON.stringify(themes, null, 2) + '\n');
console.log(`wrote ${highlight.SUGGESTED_THEMES.join(', ')} to ${out}`);
