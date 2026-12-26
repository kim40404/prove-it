import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { analyze } from '../dist/analyze.js';
import { normalizeConfig } from '../dist/config.js';
import { renderMarkdownSummary } from '../dist/report.js';

const demo = fileURLToPath(new URL('../examples/demo/', import.meta.url));
const cfg = normalizeConfig(JSON.parse(fs.readFileSync(path.join(demo, 'prove-it.config.json'), 'utf8')), demo);
const cli = fileURLToPath(new URL('../bin/prove-it.js', import.meta.url));

test('report --format markdown prints a self-contained summary of the demo arms', (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'prove-it-markdown-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  // Only the pass and cost columns from one offline npm run demo. The workspace path affects its seed.
  const observations = {
    baseline: [
      [true, 0.0764], [true, 0.0764], [false, 0.0764], [true, 0.0764],
      [true, 0.0764], [false, 0.0765], [true, 0.0765], [true, 0.0765],
    ],
    'minimal-diff': [
      [true, 0.0407], [true, 0.0407], [true, 0.0408], [true, 0.0408],
      [true, 0.0408], [true, 0.0408], [true, 0.0408], [true, 0.0408],
    ],
  };
  const rows = cfg.arms.flatMap(({ name }) => observations[name].map(([passed, costUsd], run) => ({
    arm: name, task: cfg.tasks[0].id, run, passed, costUsd,
  })));
  fs.writeFileSync(path.join(dir, 'config.json'), JSON.stringify(cfg));
  fs.writeFileSync(path.join(dir, 'results.jsonl'), rows.map(row => JSON.stringify(row)).join('\n'));
  const summary = renderMarkdownSummary(analyze(rows, cfg));
  assert.match(summary, /95% Wilson/);
  assert.match(summary, /95% bootstrap/);
  assert.ok(summary.includes('| baseline | 75% [41%–93%] |'));
  assert.ok(summary.includes('| minimal-diff | 100% [68%–100%] | +25 pts [+0, +63] | −$0.036 [−$0.036, −$0.036] |'));
  assert.match(summary, /minimal-diff.*vs.*baseline.*PROVEN/);
  const output = execFileSync(process.execPath, [cli, 'report', dir, '--format', 'markdown'], { encoding: 'utf8' });
  assert.equal(output.trim(), summary.trim());
  assert.deepEqual(fs.readdirSync(dir).sort(), ['config.json', 'results.jsonl']);
});

test('summary keeps arm names in their cells and leaves missing data blank', () => {
  const arms = [{ ...cfg.arms[0], name: 'constructor' }, { ...cfg.arms[1], name: 'new|arm\n<b>test</b>' }];
  const summary = renderMarkdownSummary(analyze([], { ...cfg, arms, compareTo: 'constructor' }));
  assert.ok(summary.includes('| new&#124;arm &lt;b&gt;test&lt;/b&gt; | — | — | — |'));
  assert.match(summary, /INCONCLUSIVE/);
  assert.doesNotMatch(summary, /NaN|undefined|<b>/);
});

test('every configured challenger has a verdict even for special object keys', () => {
  const arms = [...cfg.arms, { ...cfg.arms[1], name: '__proto__' }];
  const summary = renderMarkdownSummary(analyze([], { ...cfg, arms }));
  assert.equal(summary.match(/INCONCLUSIVE/g)?.length, 2);
});

test('report rejects missing and unknown format names before opening results', () => {
  for (const flags of [['--format'], ['--format', 'other']]) {
    const result = spawnSync(process.execPath, [cli, 'report', ...flags], { encoding: 'utf8' });
    assert.equal(result.status, 2);
    assert.match(result.stderr, /--format markdown/);
    assert.equal(result.stdout, '');
  }
});
