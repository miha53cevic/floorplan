import { beforeAll, describe, expect, test } from 'bun:test';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { exportPlan } from '../src/cli/export.ts';
import { setAnswers } from '../src/cli/store.ts';
import { plannerCss } from '../src/cli/theme.ts';
import { tempRoot } from './helpers.ts';

const root = tempRoot();
const dir = join(root, '.floorplan');
const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47]);

beforeAll(() => {
  process.env.FLOORPLAN_HOME = join(root, '.home');
  mkdirSync(join(root, '.home'), { recursive: true });
  writeFileSync(join(root, '.home', 'settings.json'), JSON.stringify({ theme: 'andromeda-italic' }));
  mkdirSync(join(dir, 'p.assets', 'fonts'), { recursive: true });
  writeFileSync(
    join(dir, 'p.assets', 'mock.css'),
    '.a{background:url(fonts/x.png)} .b{background:url(https://x.test/y.png)}',
  );
  writeFileSync(join(dir, 'p.assets', 'fonts', 'x.png'), PNG);
  writeFileSync(join(dir, 'p.assets', 'mock.js'), 'window.s = "</script>";');
  writeFileSync(join(dir, 'p.assets', 'logo.png'), PNG);
  mkdirSync(join(dir, 'p'), { recursive: true });
  writeFileSync(join(dir, 'p', 'secret.txt'), 'state');
  writeFileSync(
    join(dir, 'p.html'),
    `<!doctype html><html lang="en"><head><link rel="stylesheet" href="planner.css">
<link rel="stylesheet" href="p.assets/mock.css">
<script src="https://cdn.jsdelivr.net/npm/x.js"></script></head><body><main>
<img src="p.assets/logo.png" alt=""><img src="p.assets/../p/secret.txt" alt=""><img src="p.assets/missing.png" alt="">
<fieldset data-decision="pick"><legend>Pick</legend>
<label><input type="radio" name="pick" value="a" checked> A</label>
<label><input type="radio" name="pick" value="b"> B</label></fieldset>
<fieldset data-decision="many"><legend>Many</legend>
<label><input type="checkbox" name="many" value="x"> X</label>
<label><input type="checkbox" name="many" value="y"> Y</label></fieldset>
<fieldset data-decision="free"><legend>Free</legend><textarea name="free"></textarea></fieldset>
<fieldset data-decision="untouched"><legend>U</legend>
<label><input type="radio" name="u" value="r" checked> R</label></fieldset>
<script src="p.assets/mock.js"></script></main></body></html>`,
  );
  writeFileSync(
    join(dir, 'own.html'),
    '<!doctype html><html><head><style>p{}</style></head><body><p>x</p></body></html>',
  );
  setAnswers(root, 'p', [], { pick: 'b', many: ['x', 'y'], free: 'a <b> & c' }, {});
});

describe('exportPlan', () => {
  test('planner.css and the assets go inline; CDN links, ../ and missing files stay as written', () => {
    const html = exportPlan(root, 'p');
    expect(html).not.toContain('href="planner.css"');
    expect(html).toContain(plannerCss.slice(0, 200));
    expect(html).not.toContain('p.assets/mock.css');
    expect(html).toContain(`url("data:image/png;base64,${PNG.toString('base64')}")`);
    expect(html).toContain('url(https://x.test/y.png)');
    expect(html).toContain('window.s = "<\\/script>";');
    expect(html).not.toContain('src="p.assets/mock.js"');
    expect(html).toContain(`src="data:image/png;base64,${PNG.toString('base64')}"`);
    expect(html).toContain('src="p.assets/../p/secret.txt"');
    expect(html).not.toContain('state</');
    expect(html).toContain('src="p.assets/missing.png"');
    expect(html).toContain('src="https://cdn.jsdelivr.net/npm/x.js"');
    // the planner's SDK isn't added: the plan's own two scripts only
    expect(html.match(/<script\b/g)).toHaveLength(2);
  });

  test('the reader’s answers are checked; an unanswered decision keeps its recommendation', () => {
    const html = exportPlan(root, 'p');
    expect(html).toMatch(/value="a"\s*>/);
    expect(html).toMatch(/value="b" checked/);
    expect(html).toMatch(/value="x" checked/);
    expect(html).toMatch(/value="y" checked/);
    expect(html).toContain('<textarea name="free">a &lt;b&gt; &amp; c</textarea>');
    expect(html).toMatch(/value="r" checked/);
  });

  test('a plan on planner.css wears the reader’s theme; one with its own look is left alone', () => {
    expect(exportPlan(root, 'p')).toMatch(/<html lang="en" style="--code-fg:[^"]+" data-appearance="dark">/);
    const own = exportPlan(root, 'own');
    expect(own).toContain('<html><head>');
    expect(own).not.toContain('--code-fg');
  });

  test('an unknown plan throws', () => {
    expect(() => exportPlan(root, 'nope')).toThrow('no plan named nope');
  });
});
